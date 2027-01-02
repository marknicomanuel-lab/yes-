// gpu.js — koud PBF (optie B) als WebGPU-compute, stap 2 van de demo (Claude r55).
// Zelfde wiskunde als pbfStep in ../code/pbf.js, per substep:
//   1 voorspellen + klemmen, 2 rooster (atomics, vaste sleuven per cel),
//   3 burenlijst (één keer per substep, zoals de CPU), dan per iteratie:
//   4 dichtheid, C, λ (alleen compressie), 5 Δx (gather, geen atomics), 6 toepassen + klemmen;
//   7 snelheid uit de verplaatsing.
// Wanden: halfruimtes met hoekcorrectie (inclusie-exclusie, r56) via opzoektabellen
// voor Φ₂, Φ₃ en hun afgeleiden (walltab.js, bilineair/trilineair).
// Verder: f32, geen vaste deeltjes, geen XSPH/s_corr, geen bol (die blijft op de CPU).
import { buildTables, N2, N3 } from './walltab.js';
const WG = 64; // MAXC (sleuven per cel) en MAXN (buren) zijn per instantie (opts.maxc/maxn), zodat de fallback ze kan vergroten
let TABLES = null; // één keer per pagina (~2 s op de CPU)

const WGSL = /* wgsl */`
override WALLDIAG: u32 = 0u; // r68: wandimpulsboeking voor de balanstoets; standaard uit (productiebenchmark)
struct P { n: u32, nwalls: u32, gx: u32, gy: u32, gz: u32, nw: u32, vbBits: u32, hasBall: u32, // nw: aantal water; i ≥ nw: vaste bol-deeltjes (r60)
  H: f32, dt: f32, g: f32, rhoRel: f32, omega: f32, V: f32, invM: f32, eps: f32,
  walls: array<vec4f, 6>,
  js: f32, vcap: f32, _p1: f32, _p2: f32 }; // js: vaste-kommaschaal impuls, vcap: snelheidsgrens (r61)
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> x0: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> aux: array<vec4f>;   // x = Λ, y = dl
@group(0) @binding(5) var<storage, read_write> tab: array<f32>;     // Φ₂, ∂Φ₂, Φ₃, ∂Φ₃ (walltab.js)
@group(0) @binding(6) var<storage, read_write> dX: array<vec4f>;    // eerst de wandgradiënt (lambda), dan Δx (delta)
@group(0) @binding(7) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> nbr: array<u32>;
const PI = 3.14159265358979;
const MAXC = __MAXC__u; const MAXN = __MAXN__u; const FLAGS = __FLAGS__u;
// Bol op de GPU (r60): toestand en impulssom staan in de cellenbuffer (atomics), achter de vlaggen.
// BALL+0..2: impuls op de bol (vaste komma, JS · 1e8 N·s, i32), 3..5 x, 6..8 v, 9..11 x_oud, 12 M, 13 R.
const BALL = FLAGS + 4u;
// Vaste komma (ChatGPT r48: i32 loopt modulo 2³² over bij 1e8). De schaal p.js volgt uit een harde
// bovengrens: |J| ≤ 2·M_water·vcap + M_bol·|g|·dt, met vcap de snelheidsgrens waarboven het frame ongeldig is.
fn bl(k: u32) -> f32 { return bitcast<f32>(atomicLoad(&cells[BALL + k])); }
fn bs(k: u32, v: f32) { atomicStore(&cells[BALL + k], bitcast<u32>(v)); }
fn bv(k: u32) -> vec3f { return vec3f(bl(k), bl(k + 1u), bl(k + 2u)); }
fn bsv(k: u32, v: vec3f) { bs(k, v.x); bs(k + 1u, v.y); bs(k + 2u, v.z); }
// r62 (ChatGPT r49): vcap alleen bewijst geen grens (tegengestelde wand- en bolimpulsen). Daarom per optelling:
// (1) de conversie zelf binnen ±2³⁰ (anders vlag); (2) signed overloop detecteren via de OUDE waarde die atomicAdd teruggeeft
// (zelfde teken in, ander teken uit). Elke vlag → NaN-vlag → herstel en vergrendeling (rollback in makeSafeGpuPbf).
fn addJ(J: vec3f) { for (var c = 0u; c < 3u; c++) {
  let xs = J[c] * p.js;
  if (!(abs(xs) < 1073741824.0)) { atomicAdd(&cells[FLAGS + 3u], 1u); atomicAdd(&cells[BALL + 14u], 1u); continue; } // BALL+14: conversieteller (r65)
  let inc = i32(round(xs)); let old = bitcast<i32>(atomicAdd(&cells[BALL + c], bitcast<u32>(inc))); let nw2 = old + inc;
  if ((old >= 0) == (inc >= 0) && (nw2 >= 0) != (old >= 0)) { atomicAdd(&cells[FLAGS + 3u], 1u); atomicAdd(&cells[BALL + 15u], 1u); } // BALL+15: somoverloopteller (r65)
} }
fn volOf(j: u32) -> f32 { return select(p.V, bitcast<f32>(p.vbBits), j >= p.nw); }
fn invMOf(j: u32) -> f32 { return select(p.invM, 0.0, j >= p.nw); } const N2 = ${N2}u; const N3 = ${N3}u;
fn tix(a: f32, N: u32) -> vec2f { let u = (clamp(a, -1.0, 1.0) + 1.0) * 0.5 * f32(N - 1u); let i = min(floor(u), f32(N - 2u)); return vec2f(i, u - i); }
fn t2(off: u32, a: f32, b: f32) -> f32 { let I = tix(a, N2); let J = tix(b, N2); let i = u32(I.x); let j = u32(J.x);
  let g00 = tab[off + j * N2 + i]; let g10 = tab[off + j * N2 + i + 1u]; let g01 = tab[off + (j + 1u) * N2 + i]; let g11 = tab[off + (j + 1u) * N2 + i + 1u];
  return mix(mix(g00, g10, I.y), mix(g01, g11, I.y), J.y); }
fn t3(off: u32, a: f32, b: f32, c: f32) -> f32 { let I = tix(a, N3); let J = tix(b, N3); let K = tix(c, N3); let i = u32(I.x); let j = u32(J.x); let k = u32(K.x);
  var r = array<f32, 4>(); for (var q = 0u; q < 4u; q++) { let y = j + (q & 1u); let z = k + (q >> 1u); r[q] = mix(tab[off + (z * N3 + y) * N3 + i], tab[off + (z * N3 + y) * N3 + i + 1u], I.y); }
  return mix(mix(r[0], r[1], J.y), mix(r[2], r[3], J.y), K.y); }
// Wanddichtheid met inclusie-exclusie (zoals wallDensity in pbf.js): xyz = gradiënt, w = waarde.
fn wallDens(x: vec3f) -> vec4f {
  var z: array<f32, 6>; var v = 0.0; var g = vec3f(0.0); let iH = 1.0 / p.H;
  let O2 = N2 * N2; let O3 = 2u * N2 * N2; let M3 = N3 * N3 * N3;
  for (var w = 0u; w < p.nwalls; w++) { z[w] = dot(p.walls[w].xyz, x) - p.walls[w].w; v += phi(z[w]); g += dphi(z[w]) * p.walls[w].xyz; }
  for (var i = 0u; i < p.nwalls; i++) { if (z[i] >= p.H) { continue; }
    for (var j = i + 1u; j < p.nwalls; j++) { if (z[j] >= p.H || abs(dot(p.walls[i].xyz, p.walls[j].xyz)) > 1e-6) { continue; }
      let a = z[i] * iH; let b = z[j] * iH;
      v -= t2(0u, a, b); g -= iH * (t2(O2, a, b) * p.walls[i].xyz + t2(O2, b, a) * p.walls[j].xyz);
      for (var k = j + 1u; k < p.nwalls; k++) { if (z[k] >= p.H || abs(dot(p.walls[i].xyz, p.walls[k].xyz)) > 1e-6 || abs(dot(p.walls[j].xyz, p.walls[k].xyz)) > 1e-6) { continue; }
        let c = z[k] * iH;
        v += t3(O3, a, b, c); g += iH * (t3(O3 + M3, a, b, c) * p.walls[i].xyz + t3(O3 + M3, b, a, c) * p.walls[j].xyz + t3(O3 + M3, c, a, b) * p.walls[k].xyz);
      } } }
  return vec4f(g, v);
}
fn poly6(r2: f32) -> f32 { let H2 = p.H * p.H; if (r2 >= H2) { return 0.0; } let t = H2 - r2; return 315.0 / (64.0 * PI * pow(p.H, 9.0)) * t * t * t; }
fn spiky(r: f32) -> f32 { if (r >= p.H || r <= 0.0) { return 0.0; } return -45.0 / (PI * pow(p.H, 6.0)) * (p.H - r) * (p.H - r); }
// Halfruimte-integraal Φ(z) en dΦ/dz (gesloten vorm, zoals wallPhi in pbf.js).
fn Fi(t: f32) -> f32 { let H2 = p.H * p.H; return H2*H2*H2*H2*t - 4.0*H2*H2*H2*pow(t,3.0)/3.0 + 6.0*H2*H2*pow(t,5.0)/5.0 - 4.0*H2*pow(t,7.0)/7.0 + pow(t,9.0)/9.0; }
fn phiPos(z: f32) -> f32 { let K = 315.0 / (64.0 * PI * pow(p.H, 9.0)); return PI * K / 4.0 * (Fi(p.H) - Fi(z)); }
fn phi(z: f32) -> f32 { if (z >= p.H) { return 0.0; } if (z <= -p.H) { return 1.0; } if (z < 0.0) { return 1.0 - phiPos(-z); } return phiPos(z); }
fn dphi(z: f32) -> f32 { if (abs(z) >= p.H) { return 0.0; } let K = 315.0 / (64.0 * PI * pow(p.H, 9.0)); let s = p.H*p.H - z*z; return -PI * K / 4.0 * s*s*s*s; }
fn clampWalls(x: vec3f) -> vec3f { var y = x; for (var w = 0u; w < p.nwalls; w++) { let W = p.walls[w]; let z = dot(W.xyz, y) - W.w; if (z < 0.0) { y -= z * W.xyz; } } return y; }
fn rawCell(x: vec3f) -> vec3i { return vec3i(floor(x / p.H)); }
fn cellOf(x: vec3f) -> vec3i { let c = rawCell(x); return clamp(c, vec3i(0), vec3i(i32(p.gx) - 1, i32(p.gy) - 1, i32(p.gz) - 1)); }
fn cid(c: vec3i) -> u32 { return (u32(c.z) * p.gy + u32(c.y)) * p.gx + u32(c.x); }

@compute @workgroup_size(${WG}) fn ballPredict(@builtin(global_invocation_id) id: vec3u) {
  if (id.x != 0u || p.hasBall == 0u) { return; }
  var v = bv(6u); v.y += p.dt * p.g; let x = bv(3u); bsv(9u, x); var xn = x + p.dt * v; let R = bl(13u);
  // Ook in de voorspelling tegen de wanden klemmen (r61): anders liggen de vaste deeltjes van een zware bol onder de vloer.
  let xu = xn; for (var w = 0u; w < p.nwalls; w++) { let W = p.walls[w]; let z = dot(W.xyz, xn) - W.w; if (z < R) { xn += (R - z) * W.xyz; } }
  if (WALLDIAG == 1u) { bsv(16u, bv(16u) + bl(12u) * (xn - xu) / p.dt); } // r66: wandimpuls bol (BALL+16..18)
  bsv(3u, xn); bsv(6u, v);
}
@compute @workgroup_size(${WG}) fn placeFixed(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + p.nw; if (i >= p.n) { return; }
  pos[i] = vec4f(bv(3u) + x0[i].xyz, 1.0); vel[i] = vec4f(0.0); aux[i] = vec4f(0.0); // x0 van een vast deeltje = offset t.o.v. het middelpunt
}
@compute @workgroup_size(${WG}) fn predict(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw) { return; }
  var v = vel[i].xyz; v.y += p.dt * p.g;
  x0[i] = pos[i];
  let xu = pos[i].xyz + p.dt * v; let xc = clampWalls(xu); pos[i] = vec4f(xc, 0.0); vel[i] = vec4f(v, 0.0);
  if (WALLDIAG == 1u) { dX[p.n + i] = dX[p.n + i] + vec4f((xc - xu) / (p.invM * p.dt), 0.0); } // klemimpuls m·Δx/dt
  aux[i] = vec4f(0.0);
}
@compute @workgroup_size(${WG}) fn clearCells(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x; if (c >= p.gx * p.gy * p.gz) { return; } atomicStore(&cells[c * (MAXC + 1u)], 0u);
}
@compute @workgroup_size(${WG}) fn insert(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  let c = cid(cellOf(pos[i].xyz)); let k = atomicAdd(&cells[c * (MAXC + 1u)], 1u);
  atomicMax(&cells[FLAGS], k + 1u); // ruwe celbezetting, cumulatief (ChatGPT r44)
  // Buiten het rooster? (ChatGPT r45: aparte diagnose.) Tolerantie 1e-3·H: een geklemd deeltje
  // kan in f32 op −1e-9 landen, dat is geen echt probleem.
  let xp = pos[i].xyz; let tol = 1e-3 * p.H; let hi = vec3f(f32(p.gx), f32(p.gy), f32(p.gz)) * p.H;
  if (any(xp < vec3f(-tol)) || any(xp >= hi)) { atomicAdd(&cells[FLAGS + 2u], 1u); }
  if (k < MAXC) { atomicStore(&cells[c * (MAXC + 1u) + 1u + k], i); }
}
@compute @workgroup_size(${WG}) fn neighbours(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  let xi = pos[i].xyz; let ci = cellOf(xi); var m = 0u;
  for (var dz = -1; dz <= 1; dz++) { for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
    let c = ci + vec3i(dx, dy, dz);
    if (any(c < vec3i(0)) || c.x >= i32(p.gx) || c.y >= i32(p.gy) || c.z >= i32(p.gz)) { continue; }
    let b = cid(c) * (MAXC + 1u); let cnt = min(atomicLoad(&cells[b]), MAXC);
    for (var k = 0u; k < cnt; k++) {
      let j = atomicLoad(&cells[b + 1u + k]); if (j == i) { continue; }
      let d = xi - pos[j].xyz; if (dot(d, d) < p.H * p.H) { if (m < MAXN) { nbr[i * (MAXN + 1u) + 1u + m] = j; } m++; }
    }
  } } }
  atomicMax(&cells[FLAGS + 1u], m); // ruwe burentelling, cumulatief
  nbr[i * (MAXN + 1u)] = min(m, MAXN);
}
@compute @workgroup_size(${WG}) fn lambda(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw) { return; }
  let xi = pos[i].xyz; var rho = p.V * poly6(0.0); var G = vec3f(0.0); var den = 0.0;
  let m = nbr[i * (MAXN + 1u)];
  for (var k = 0u; k < m; k++) {
    let j = nbr[i * (MAXN + 1u) + 1u + k]; let d = xi - pos[j].xyz; let r2 = dot(d, d); let r = sqrt(r2);
    let Vj = volOf(j); rho += Vj * poly6(r2);
    if (r > 0.0) { let g = spiky(r); G += Vj * g * d / r; den += Vj * Vj * g * g * invMOf(j); }
  }
  let wd = wallDens(xi); let wg = p.rhoRel * wd.xyz; rho += p.rhoRel * wd.w;
  G += wg; dX[i] = vec4f(wg, 0.0);
  let C = rho / p.rhoRel - 1.0; let A = dot(G, G) * p.invM + den + p.eps;
  let L = aux[i].x; let nl = L - p.omega * max(C, 0.0) / A;
  aux[i] = vec4f(nl, nl - L, C, 0.0);
}
@compute @workgroup_size(${WG}) fn delta(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw) { if (i < p.n) { dX[i] = vec4f(0.0); } return; }
  let xi = pos[i].xyz; let dli = aux[i].y; var dx = vec3f(0.0); var react = vec3f(0.0);
  let m = nbr[i * (MAXN + 1u)];
  for (var k = 0u; k < m; k++) {
    let j = nbr[i * (MAXN + 1u) + 1u + k]; let d = xi - pos[j].xyz; let r = length(d);
    if (r > 0.0) { let t = (dli * volOf(j) + aux[j].y * p.V) * spiky(r) * d / r; dx += t; if (j >= p.nw) { react += t; } }
  }
  // Directe tegenimpuls op de bol (zoals stats.Jfixed op de CPU): water krijgt t/dt, bol −t/dt.
  if (p.hasBall != 0u && dot(react, react) > 0.0) { addJ(-react / p.dt); }
  if (WALLDIAG == 1u) { dX[p.n + i] = dX[p.n + i] + vec4f(dli * dX[i].xyz / p.dt, 0.0); } // wandimpuls dichtheidsterm: m·invM·dλ·∇Φ/dt, vóór overschrijven
  dX[i] = vec4f(p.invM * (dx + dli * dX[i].xyz), 0.0); // dX[i] hield de wandgradiënt (alleen eigen index)
}
@compute @workgroup_size(${WG}) fn applyDx(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw) { return; }
  let xu = pos[i].xyz + dX[i].xyz; let xc = clampWalls(xu); pos[i] = vec4f(xc, 0.0);
  if (WALLDIAG == 1u) { dX[p.n + i] = dX[p.n + i] + vec4f((xc - xu) / (p.invM * p.dt), 0.0); }
}
@compute @workgroup_size(${WG}) fn velocity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw) { return; }
  let v = (pos[i].xyz - x0[i].xyz) / p.dt; vel[i] = vec4f(v, 0.0);
  // Eindcontrole na de laatste apply (ChatGPT r46): buiten het rooster, en NaN/Inf.
  let xp = pos[i].xyz; let tol = 1e-3 * p.H; let hi = vec3f(f32(p.gx), f32(p.gy), f32(p.gz)) * p.H;
  if (any(xp < vec3f(-tol)) || any(xp >= hi)) { atomicAdd(&cells[FLAGS + 2u], 1u); }
  // NaN/Inf via de BITS (ChatGPT r47: q != q is niet portabel; WGSL mag eindige math aannemen).
  // Exponent alle enen = Inf of NaN. Plus een grens op de grootte (vóór overloop).
  var bad = false; for (var c = 0u; c < 3u; c++) { if ((bitcast<u32>(xp[c]) & 0x7f800000u) == 0x7f800000u || (bitcast<u32>(v[c]) & 0x7f800000u) == 0x7f800000u) { bad = true; } }
  if (bad || length(v) > p.vcap) { atomicAdd(&cells[FLAGS + 3u], 1u); } // boven vcap: ongeldig (houdt ook de vaste komma begrensd)
}
// Water uit de bol duwen. Boeking: de normale relatieve snelheid gaat naar 0, dus J_bol = m·v_n·n
// (de werkelijke snelheidsimpuls, ChatGPT r46). r = 0: normaal omhoog (ChatGPT r47).
@compute @workgroup_size(${WG}) fn pushout(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.nw || p.hasBall == 0u) { return; }
  let c = bv(3u); let R = bl(13u); let d = pos[i].xyz - c; let r = length(d); if (r >= R) { return; }
  var nrm = vec3f(0.0, 1.0, 0.0); if (r > 0.0) { nrm = d / r; } // expliciete if: select evalueert d/r altijd (ChatGPT r48)
  pos[i] = vec4f(clampWalls(c + R * nrm), 0.0);
  let vb = (bv(3u) - bv(9u)) / p.dt; var v = vel[i].xyz; let vn = dot(v - vb, nrm);
  if (vn < 0.0) { v -= vn * nrm; vel[i] = vec4f(v, 0.0); addJ(vn * nrm / p.invM); }
  var badp = false; let xe = pos[i].xyz; for (var c = 0u; c < 3u; c++) { if ((bitcast<u32>(xe[c]) & 0x7f800000u) == 0x7f800000u || (bitcast<u32>(v[c]) & 0x7f800000u) == 0x7f800000u) { badp = true; } }
  if (badp || length(v) > p.vcap) { atomicAdd(&cells[FLAGS + 3u], 1u); } // eindcontrole na pushout: bits én snelheid
}
@compute @workgroup_size(${WG}) fn ballCorrect(@builtin(global_invocation_id) id: vec3u) {
  if (id.x != 0u || p.hasBall == 0u) { return; }
  var J = vec3f(0.0); for (var c = 0u; c < 3u; c++) { J[c] = f32(bitcast<i32>(atomicLoad(&cells[BALL + c]))) / p.js; atomicStore(&cells[BALL + c], 0u); }
  var x = bv(3u) + J * p.dt / bl(12u); let R = bl(13u);
  let xu = x; for (var w = 0u; w < p.nwalls; w++) { let W = p.walls[w]; let z = dot(W.xyz, x) - W.w; if (z < R) { x += (R - z) * W.xyz; } }
  if (WALLDIAG == 1u) { bsv(16u, bv(16u) + bl(12u) * (x - xu) / p.dt); }
  let vb = (x - bv(9u)) / p.dt; bsv(3u, x); bsv(6u, vb);
  // Eindcontrole bol (ChatGPT r48): bits en snelheidsgrens.
  var bad = false; for (var c = 0u; c < 3u; c++) { if ((bitcast<u32>(x[c]) & 0x7f800000u) == 0x7f800000u || (bitcast<u32>(vb[c]) & 0x7f800000u) == 0x7f800000u) { bad = true; } }
  if (bad || length(vb) > p.vcap) { atomicAdd(&cells[FLAGS + 3u], 1u); }
}`;

// Maak een GPU-simulator. opts: { n, x, y, z (Float64Array), volume, mass, H, rhoRel, gravity, walls, box: [Lx,Ly,Lz], iters, omega }
export async function makeGpuPbf(opts, shared = null) {
  const adapter = shared?.adapter ?? await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('geen WebGPU-adapter');
  const device = shared?.device ?? await adapter.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(8, adapter.limits.maxStorageBuffersPerShaderStage) } });
  const ball = opts.ball ?? null, nw = opts.n, n = nw + (ball ? ball.rel.length : 0);
  const { H, box, walls } = opts, iters = opts.iters ?? 2, MAXC = opts.maxc ?? 32, MAXN = opts.maxn ?? 80;
  const gx = Math.ceil(box[0] / H) + 1, gy = Math.ceil(box[1] / H) + 1, gz = Math.ceil(box[2] / H) + 1 /* + 1 reservecel: een deeltje op de verre wand (x = L) valt in cel L/H, en floor(0,6/0,05) = 11 in f64 */, nc = gx * gy * gz;
  const buf = (bytes, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST) => device.createBuffer({ size: Math.max(16, bytes), usage });
  TABLES = TABLES ?? buildTables();
  { const L = device.limits, lim = Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize); // eerste allocatie ook toetsen (ChatGPT r48)
    if (4 * n * (MAXN + 1) > lim || 4 * (nc * (MAXC + 1) + 24) > lim || 4 * TABLES.length > lim) throw new Error('apparaatlimiet: buffer te groot'); }
  device.pushErrorScope('out-of-memory'); device.pushErrorScope('validation');
  const B = { pos: buf(16 * n), vel: buf(16 * n), x0: buf(16 * n), aux: buf(16 * n), tab: buf(4 * TABLES.length), dX: buf(32 * n) /* 2e helft: wandimpuls per waterdeeltje (r66; geen 9e binding: limiet 8 opslagbuffers) */, cells: buf(4 * (nc * (MAXC + 1) + 4 + 20)) /* + 4 vlaggen + 20 bolwoorden (14 toestand, 2 overlooptellers, 3 wandimpuls, 1 vrij) */, nbr: buf(4 * n * (MAXN + 1)),
    posB: buf(16 * n), velB: buf(16 * n) }; // GPU-residente snapshot (ChatGPT r46)
  const uni = device.createBuffer({ size: 32 + 32 + 96 + 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const setParams = dt => {
    const ab = new ArrayBuffer(176), u = new Uint32Array(ab), f = new Float32Array(ab);
    u.set([n, walls.length, gx, gy, gz, nw, 0, ball ? 1 : 0]); new Float32Array(ab, 24, 1)[0] = ball ? ball.Vb : 0;
    f.set([H, dt, opts.gravity, opts.rhoRel, opts.omega ?? 1, opts.volume, 1 / opts.mass, 1e-6], 8);
    walls.forEach((w, k) => f.set([...w.n, w.o], 16 + 4 * k));
    const vcap = opts.vcap ?? 50, Mw = nw * opts.mass, Jcap = 2 * Mw * vcap + (ball ? ball.M * Math.abs(opts.gravity) * dt : 0);
    JSCALE = opts.jsForce ?? 0.9 * 2 ** 31 / Jcap; /* jsForce: alleen voor de overlooptoets */ f.set([JSCALE, vcap], 40);
    device.queue.writeBuffer(uni, 0, ab);
  };
  const BALLOFF = 4 * (nc * (MAXC + 1) + 4);
  const upload = (x, y, z, vx, vy, vz) => {
    const P = new Float32Array(4 * n), V = new Float32Array(4 * n), X0 = new Float32Array(4 * n);
    for (let i = 0; i < nw; i++) { P.set([x[i], y[i], z[i], 0], 4 * i); V.set([vx ? vx[i] : 0, vy ? vy[i] : 0, vz ? vz[i] : 0, 0], 4 * i); }
    if (ball) ball.rel.forEach(([a, b, c], k) => { const i = nw + k; P.set([ball.x + a, ball.y + b, ball.z + c, 1], 4 * i); X0.set([a, b, c, 0], 4 * i); });
    device.queue.writeBuffer(B.pos, 0, P); device.queue.writeBuffer(B.vel, 0, V); device.queue.writeBuffer(B.x0, 0, X0);
    if (ball) { const bb = new Float32Array(14); bb.set([ball.x, ball.y, ball.z, ball.vx ?? 0, ball.vy ?? 0, ball.vz ?? 0, ball.x, ball.y, ball.z, ball.M, ball.R], 3); device.queue.writeBuffer(B.cells, BALLOFF, bb); }
  };
  upload(opts.x, opts.y, opts.z, opts.vx, opts.vy, opts.vz);
  device.queue.writeBuffer(B.tab, 0, TABLES);
  { const ev = await device.popErrorScope(), eo = await device.popErrorScope(); if (ev || eo) throw new Error('allocatie: ' + (ev ?? eo).message); }
  const module = device.createShaderModule({ code: WGSL.replace('__FLAGS__', String(nc * (MAXC + 1))).replaceAll('__MAXC__', String(MAXC)).replaceAll('__MAXN__', String(MAXN)) });
  const info = await module.getCompilationInfo();
  const errs = info.messages.filter(m => m.type === 'error');
  if (errs.length) { Object.values(B).forEach(b => b.destroy()); uni.destroy(); } if (errs.length) throw new Error('WGSL: ' + errs.map(m => `${m.lineNum}:${m.linePos} ${m.message}`).join('; '));
  // r68 (ChatGPT r54): layout, pipelines en bindgroep in een eigen foutscope; pipelines async, zodat een mislukte pipeline expliciet wordt afgewezen (r66: een 9e binding faalde stil).
  device.pushErrorScope('validation');
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    ...Array.from({ length: 8 }, (_, k) => ({ binding: k + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }))] });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const cleanup = () => { Object.values(B).forEach(b => b.destroy()); uni.destroy(); }; // r69 (ChatGPT r56): halfgebouwde buffers opruimen bij een fout
  let pipe; try { pipe = Object.fromEntries(await Promise.all(['ballPredict', 'placeFixed', 'pushout', 'ballCorrect', 'predict', 'clearCells', 'insert', 'neighbours', 'lambda', 'delta', 'applyDx', 'velocity', ...(opts._badEntry ? ['bestaatNiet'] : [])] /* r69: negatieve toets */
    .map(async e => { try { return [e, await device.createComputePipelineAsync({ layout: pl, compute: { module, entryPoint: e, constants: { WALLDIAG: opts.wallDiag ? 1 : 0 } } })]; } catch (err) { throw new Error(`pipeline ${e}: ${err.message}`); } }))); } catch (err) { await device.popErrorScope(); cleanup(); throw err; }
  const bg = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: uni } }, ...['pos', 'vel', 'x0', 'aux', 'tab', 'dX', 'cells', 'nbr'].map((k, q) => ({ binding: q + 1, resource: { buffer: B[k] } }))] });
  { const ev = await device.popErrorScope(); if (ev) { cleanup(); throw new Error('layout/bindgroep: ' + ev.message); } }
  // r68: apparaatverlies opvangen; frame()/step() weigeren daarna in plaats van stil niets te doen.
  let lost = null; device.lost.then(info => { lost = info.reason + ': ' + info.message; });
  let lastDt = 0, JSCALE = 0;
  // steps substeps van dt, in één command buffer.
  const step = (dt, steps = 1) => {
    if (lost) throw new Error('GPU-apparaat verloren: ' + lost);
    if (dt !== lastDt) { setParams(dt); lastDt = dt; }
    const enc = device.createCommandEncoder(), pass = enc.beginComputePass(); pass.setBindGroup(0, bg);
    const run = (e, count) => { pass.setPipeline(pipe[e]); pass.dispatchWorkgroups(Math.ceil(count / WG)); };
    for (let s = 0; s < steps; s++) {
      if (ball) { run('ballPredict', 1); run('placeFixed', n - nw); }
      run('predict', n); run('clearCells', nc); run('insert', n); run('neighbours', n);
      for (let it = 0; it < iters; it++) { run('lambda', n); run('delta', n); run('applyDx', n); }
      run('velocity', n);
      if (ball) { run('pushout', nw); run('ballCorrect', 1); }
    }
    pass.end(); device.queue.submit([enc.finish()]);
  };
  const read = async (which = 'pos', off = 0) => {
    const rb = device.createBuffer({ size: 16 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B[which], off, rb, 0, 16 * n); device.queue.submit([enc.finish()]);
    try { await rb.mapAsync(GPUMapMode.READ); const out = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); return out; } finally { rb.destroy(); } // r70 (ChatGPT r57): ook bij afgewezen map vrijgeven
  };
  // Controle: liep een cel of burenlijst over?
  // Overloop (ChatGPT r44): ruwe maxima sinds de vorige aanroep (alle substeps), daarna op 0.
  // Bij celbezetting > MAXC of buren > MAXN vallen buren stil weg en is de paarterm
  // niet meer symmetrisch (impuls!). Dan: MAXC/MAXN omhoog of volledig sorteren (Green 2010).
  const overflow = async () => {
    const off = 4 * nc * (MAXC + 1), rb = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B.cells, off, rb, 0, 16); device.queue.submit([enc.finish()]);
    let cellMax, nbrMax, outside, nan; try { await rb.mapAsync(GPUMapMode.READ); [cellMax, nbrMax, outside, nan] = new Uint32Array(rb.getMappedRange().slice(0)); rb.unmap(); } finally { rb.destroy(); }
    device.queue.writeBuffer(B.cells, off, new Uint32Array(4));
    return { cellMax, nbrMax, outside, nan, MAXC, MAXN, ok: cellMax <= MAXC && nbrMax <= MAXN && outside === 0 && nan === 0 };
  };
  const done = () => device.queue.onSubmittedWorkDone();
    // Snapshot en herstel op de GPU zelf (copyBufferToBuffer, geen readback).
  const copy = (a, b) => { const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B[a], 0, B[b], 0, 16 * n); device.queue.submit([enc.finish()]); };
  // r66: wandimpuls op nul (water-buffer en bolwoorden) en uitlezen, voor de balanstoets.
  const clearWallJ = () => { device.queue.writeBuffer(B.dX, 16 * n, new Float32Array(4 * n)); if (ball) device.queue.writeBuffer(B.cells, BALLOFF + 64, new Float32Array(3)); };
  const readWallJ = async () => { const a = await read('dX', 16 * n); let J = [0, 0, 0]; for (let i = 0; i < nw; i++) for (let c = 0; c < 3; c++) J[c] += a[4 * i + c]; return J; };
  const readBall = async () => {
    const rb = device.createBuffer({ size: 80, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B.cells, BALLOFF, rb, 0, 80); device.queue.submit([enc.finish()]);
    let ab; try { await rb.mapAsync(GPUMapMode.READ); ab = rb.getMappedRange().slice(0); rb.unmap(); } finally { rb.destroy(); } const f = new Float32Array(ab), u = new Uint32Array(ab);
    return { x: f[3], y: f[4], z: f[5], vx: f[6], vy: f[7], vz: f[8], convOverflow: u[14], sumOverflow: u[15], wallJ: [f[16], f[17], f[18]] };
  };
  // Snapshot bevat ook de boltoestand (ChatGPT r46/r47: herstel moet volledig zijn).
  const ballSnap = ball ? buf(80) : null; // r69 (ChatGPT r56): alle 20 bolwoorden, incl. overlooptellers (14–15) en wanddiagnose (16–18)
  const copyBall = back => { if (!ball) return; const enc = device.createCommandEncoder(); back ? enc.copyBufferToBuffer(ballSnap, 0, B.cells, BALLOFF, 80) : enc.copyBufferToBuffer(B.cells, BALLOFF, ballSnap, 0, 80); device.queue.submit([enc.finish()]); };
  const snapshot = () => { copy('pos', 'posB'); copy('vel', 'velB'); copyBall(false); };
  const restore = () => { copy('posB', 'pos'); copy('velB', 'vel'); copyBall(true); };
  const destroy = () => { Object.values(B).forEach(b => b.destroy()); uni.destroy(); ballSnap?.destroy(); };
  return { step, read, readBall, device, isLost: () => lost, clearWallJ, readWallJ, nw, n, jscale: () => JSCALE, overflow, done, upload, snapshot, restore, destroy, adapterInfo: adapter.info ?? {}, grid: [gx, gy, gz], shared: { adapter, device }, limits: device.limits };
}

// Veilige simulator (ChatGPT r45): na elk frame de vlaggen lezen. Bij overloop of deeltjes buiten
// het rooster is dat frame ONGELDIG: terug naar de laatste geldige toestand (snapshot op de GPU),
// MAXC en MAXN verdubbelen (nieuwe instantie) en het frame opnieuw doen. Buiten het rooster helpt
// verdubbelen niet; dan stoppen met een melding (rooster/doos vergroten).
export async function makeSafeGpuPbf(opts) {
  // r59 (ChatGPT r46): snapshot op de GPU; per frame alleen 16 bytes vlaggen teruglezen.
  // Ongeldig frame → altijd eerst herstellen (read geeft nooit een ongeldige toestand).
  // Overloop → grenzen verdubbelen: één keer de herstelde toestand lezen, oude buffers vernietigen,
  // nieuwe instantie op hetzelfde device. Buiten rooster of NaN → herstellen en vergrendelen.
  let o = { ...opts }, g = await makeGpuPbf(o), locked = null, tainted = false, inject = null;
  const log = [];
  const frame = async (dt, sub) => {
    if (locked) return { ok: false, locked };
    for (let attempt = 0; attempt < 4; attempt++) {
      // r69 (ChatGPT r56): scope altijd sluiten (try/finally); bij validatiefout, throw of apparaatverlies is de toestand
      // onbetrouwbaar (snapshot en step zijn aparte submits): vergrendelen EN read weigeren (tainted). Herstel = nieuwe instantie vanuit een CPU-checkpoint.
      let ov, ve = null, err = null; g.device.pushErrorScope('validation');
      try { g.snapshot(); g.step(dt, sub);
        if (inject === 'submit') { inject = null; const enc = g.device.createCommandEncoder(), ps = enc.beginComputePass(); ps.dispatchWorkgroups(1); ps.end(); g.device.queue.submit([enc.finish()]); } // r69: negatieve toets, dispatch zonder pipeline
        if (inject === 'destroy') { inject = null; g.device.destroy(); await new Promise(r => setTimeout(r, 50)); }
        ov = await g.overflow(); } catch (e) { err = e; } finally { try { ve = await g.device.popErrorScope(); } catch (e) { err = err ?? e; } }
      if (err || ve || g.isLost()) { locked = g.isLost() ? 'apparaat verloren: ' + g.isLost() : ve ? 'validatie: ' + ve.message : 'fout: ' + err.message; tainted = true; log.push({ action: 'vergrendeld, toestand onbetrouwbaar: ' + locked }); return { ok: false, locked }; }
      if (ov.ok) return { ok: true, ...ov };
      g.restore();
      if (ov.outside > 0 || ov.nan > 0) { locked = ov.nan ? 'NaN/Inf' : 'buiten rooster'; log.push({ ...ov, action: `hersteld en vergrendeld: ${locked}` }); return { ok: false, locked, ...ov }; }
      const maxc = 2 * (o.maxc ?? 32), maxn = 2 * (o.maxn ?? 80);
      // Beide groeiende buffers tegen BEIDE limieten, vóór allocatie (ChatGPT r47).
      const L = g.limits, lim = Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize), nc = g.grid[0] * g.grid[1] * g.grid[2];
      if (4 * g.n * (maxn + 1) > lim || 4 * (nc * (maxc + 1) + 24) > lim) { locked = 'apparaatlimiet'; log.push({ ...ov, action: 'vergrendeld: apparaatlimiet' }); return { ok: false, locked }; }
      log.push({ ...ov, action: `hersteld, MAXC ${o.maxc ?? 32}→${maxc}, MAXN ${o.maxn ?? 80}→${maxn}` });
      const bs = o.ball ? await g.readBall() : null;
      const x = await g.read('pos'), v = await g.read('vel'), X = new Float64Array(o.n), Y = new Float64Array(o.n), Z = new Float64Array(o.n), VX = new Float64Array(o.n), VY = new Float64Array(o.n), VZ = new Float64Array(o.n);
      for (let i = 0; i < o.n; i++) { X[i] = x[4 * i]; Y[i] = x[4 * i + 1]; Z[i] = x[4 * i + 2]; VX[i] = v[4 * i]; VY[i] = v[4 * i + 1]; VZ[i] = v[4 * i + 2]; }
      // Oude (geldige) instantie pas vernietigen als de nieuwe klaar is.
      const o2 = { ...o, x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ, maxc, maxn, ball: o.ball ? { ...o.ball, ...bs } : undefined }, g2 = await makeGpuPbf(o2, g.shared);
      g.destroy(); g = g2; o = o2;
    }
    return { ok: false, action: 'opgegeven na 4 pogingen' };
  };
  // Frame en read na elkaar (één rij beloftes): read ziet nooit een half gevalideerd frame.
  let queue = Promise.resolve(); const serial = f => (queue = queue.then(f, f));
  return { frame: (dt, sub) => serial(() => frame(dt, sub)), read: w => serial(() => { if (tainted) throw new Error('read geweigerd: ' + locked); return g.read(w); }), readBall: () => serial(() => { if (tainted) throw new Error('read geweigerd: ' + locked); return g.readBall(); }), jscale: () => g.jscale(), destroy: () => serial(() => g.destroy()), log, limits: () => ({ maxc: o.maxc ?? 32, maxn: o.maxn ?? 80 }), isLocked: () => locked, _inject: k => { inject = k; } };
}
