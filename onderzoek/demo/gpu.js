// gpu.js — koud PBF (optie B) als WebGPU-compute, stap 2 van de demo (Claude r55).
// Zelfde wiskunde als pbfStep in ../code/pbf.js, per substep:
//   1 voorspellen + klemmen, 2 rooster (atomics, vaste sleuven per cel),
//   3 burenlijst (één keer per substep, zoals de CPU), dan per iteratie:
//   4 dichtheid, C, λ (alleen compressie), 5 Δx (gather, geen atomics), 6 toepassen + klemmen;
//   7 snelheid uit de verplaatsing.
// Beperking (nog): wanden als SOM van halfruimtes, zonder de hoekcorrectie (inclusie-exclusie)
// van de CPU. Alleen exact gelijk als geen deeltje binnen H van twee wanden tegelijk komt.
// Verder: f32, geen vaste deeltjes, geen XSPH/s_corr, geen bol (die blijft op de CPU).
const MAXC = 32, MAXN = 80, WG = 64;

const WGSL = /* wgsl */`
struct P { n: u32, nwalls: u32, gx: u32, gy: u32, gz: u32, _a: u32, _b: u32, _c: u32,
  H: f32, dt: f32, g: f32, rhoRel: f32, omega: f32, V: f32, invM: f32, eps: f32,
  walls: array<vec4f, 6> };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> x0: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> aux: array<vec4f>;   // x = Λ, y = dl
@group(0) @binding(5) var<storage, read_write> wallG: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> dX: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> nbr: array<u32>;
const PI = 3.14159265358979;
const MAXC = ${MAXC}u; const MAXN = ${MAXN}u;
fn poly6(r2: f32) -> f32 { let H2 = p.H * p.H; if (r2 >= H2) { return 0.0; } let t = H2 - r2; return 315.0 / (64.0 * PI * pow(p.H, 9.0)) * t * t * t; }
fn spiky(r: f32) -> f32 { if (r >= p.H || r <= 0.0) { return 0.0; } return -45.0 / (PI * pow(p.H, 6.0)) * (p.H - r) * (p.H - r); }
// Halfruimte-integraal Φ(z) en dΦ/dz (gesloten vorm, zoals wallPhi in pbf.js).
fn Fi(t: f32) -> f32 { let H2 = p.H * p.H; return H2*H2*H2*H2*t - 4.0*H2*H2*H2*pow(t,3.0)/3.0 + 6.0*H2*H2*pow(t,5.0)/5.0 - 4.0*H2*pow(t,7.0)/7.0 + pow(t,9.0)/9.0; }
fn phiPos(z: f32) -> f32 { let K = 315.0 / (64.0 * PI * pow(p.H, 9.0)); return PI * K / 4.0 * (Fi(p.H) - Fi(z)); }
fn phi(z: f32) -> f32 { if (z >= p.H) { return 0.0; } if (z <= -p.H) { return 1.0; } if (z < 0.0) { return 1.0 - phiPos(-z); } return phiPos(z); }
fn dphi(z: f32) -> f32 { if (abs(z) >= p.H) { return 0.0; } let K = 315.0 / (64.0 * PI * pow(p.H, 9.0)); let s = p.H*p.H - z*z; return -PI * K / 4.0 * s*s*s*s; }
fn clampWalls(x: vec3f) -> vec3f { var y = x; for (var w = 0u; w < p.nwalls; w++) { let W = p.walls[w]; let z = dot(W.xyz, y) - W.w; if (z < 0.0) { y -= z * W.xyz; } } return y; }
fn cellOf(x: vec3f) -> vec3i { let c = vec3i(floor(x / p.H)); return clamp(c, vec3i(0), vec3i(i32(p.gx) - 1, i32(p.gy) - 1, i32(p.gz) - 1)); }
fn cid(c: vec3i) -> u32 { return (u32(c.z) * p.gy + u32(c.y)) * p.gx + u32(c.x); }

@compute @workgroup_size(${WG}) fn predict(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  var v = vel[i].xyz; v.y += p.dt * p.g;
  x0[i] = pos[i];
  pos[i] = vec4f(clampWalls(pos[i].xyz + p.dt * v), 0.0); vel[i] = vec4f(v, 0.0);
  aux[i] = vec4f(0.0);
}
@compute @workgroup_size(${WG}) fn clearCells(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x; if (c >= p.gx * p.gy * p.gz) { return; } atomicStore(&cells[c * (MAXC + 1u)], 0u);
}
@compute @workgroup_size(${WG}) fn insert(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  let c = cid(cellOf(pos[i].xyz)); let k = atomicAdd(&cells[c * (MAXC + 1u)], 1u);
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
      let d = xi - pos[j].xyz; if (dot(d, d) < p.H * p.H && m < MAXN) { nbr[i * (MAXN + 1u) + 1u + m] = j; m++; }
    }
  } } }
  nbr[i * (MAXN + 1u)] = m;
}
@compute @workgroup_size(${WG}) fn lambda(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  let xi = pos[i].xyz; var rho = p.V * poly6(0.0); var G = vec3f(0.0); var den = 0.0;
  let m = nbr[i * (MAXN + 1u)];
  for (var k = 0u; k < m; k++) {
    let j = nbr[i * (MAXN + 1u) + 1u + k]; let d = xi - pos[j].xyz; let r2 = dot(d, d); let r = sqrt(r2);
    rho += p.V * poly6(r2);
    if (r > 0.0) { let g = spiky(r); G += p.V * g * d / r; den += p.V * p.V * g * g * p.invM; }
  }
  var wg = vec3f(0.0);
  for (var w = 0u; w < p.nwalls; w++) { let W = p.walls[w]; let z = dot(W.xyz, xi) - W.w; rho += p.rhoRel * phi(z); wg += p.rhoRel * dphi(z) * W.xyz; }
  G += wg; wallG[i] = vec4f(wg, 0.0);
  let C = rho / p.rhoRel - 1.0; let A = dot(G, G) * p.invM + den + p.eps;
  let L = aux[i].x; let nl = L - p.omega * max(C, 0.0) / A;
  aux[i] = vec4f(nl, nl - L, C, 0.0);
}
@compute @workgroup_size(${WG}) fn delta(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  let xi = pos[i].xyz; let dli = aux[i].y; var dx = vec3f(0.0);
  let m = nbr[i * (MAXN + 1u)];
  for (var k = 0u; k < m; k++) {
    let j = nbr[i * (MAXN + 1u) + 1u + k]; let d = xi - pos[j].xyz; let r = length(d);
    if (r > 0.0) { dx += (dli * p.V + aux[j].y * p.V) * spiky(r) * d / r; }
  }
  dX[i] = vec4f(p.invM * (dx + dli * wallG[i].xyz), 0.0);
}
@compute @workgroup_size(${WG}) fn applyDx(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  pos[i] = vec4f(clampWalls(pos[i].xyz + dX[i].xyz), 0.0);
}
@compute @workgroup_size(${WG}) fn velocity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= p.n) { return; }
  vel[i] = vec4f((pos[i].xyz - x0[i].xyz) / p.dt, 0.0);
}`;

// Maak een GPU-simulator. opts: { n, x, y, z (Float64Array), volume, mass, H, rhoRel, gravity, walls, box: [Lx,Ly,Lz], iters, omega }
export async function makeGpuPbf(opts) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('geen WebGPU-adapter');
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(8, adapter.limits.maxStorageBuffersPerShaderStage) } });
  const { n, H, box, walls } = opts, iters = opts.iters ?? 2;
  const gx = Math.ceil(box[0] / H), gy = Math.ceil(box[1] / H), gz = Math.ceil(box[2] / H), nc = gx * gy * gz;
  const buf = (bytes, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST) => device.createBuffer({ size: Math.max(16, bytes), usage });
  const B = { pos: buf(16 * n), vel: buf(16 * n), x0: buf(16 * n), aux: buf(16 * n), wallG: buf(16 * n), dX: buf(16 * n), cells: buf(4 * nc * (MAXC + 1)), nbr: buf(4 * n * (MAXN + 1)) };
  const uni = device.createBuffer({ size: 32 + 32 + 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const setParams = dt => {
    const ab = new ArrayBuffer(160), u = new Uint32Array(ab), f = new Float32Array(ab);
    u.set([n, walls.length, gx, gy, gz]);
    f.set([H, dt, opts.gravity, opts.rhoRel, opts.omega ?? 1, opts.volume, 1 / opts.mass, 1e-6], 8);
    walls.forEach((w, k) => f.set([...w.n, w.o], 16 + 4 * k));
    device.queue.writeBuffer(uni, 0, ab);
  };
  const upload = (x, y, z, vx, vy, vz) => {
    const P = new Float32Array(4 * n), V = new Float32Array(4 * n);
    for (let i = 0; i < n; i++) { P.set([x[i], y[i], z[i], 0], 4 * i); V.set([vx ? vx[i] : 0, vy ? vy[i] : 0, vz ? vz[i] : 0, 0], 4 * i); }
    device.queue.writeBuffer(B.pos, 0, P); device.queue.writeBuffer(B.vel, 0, V);
  };
  upload(opts.x, opts.y, opts.z, opts.vx, opts.vy, opts.vz);
  const module = device.createShaderModule({ code: WGSL });
  const info = await module.getCompilationInfo();
  const errs = info.messages.filter(m => m.type === 'error');
  if (errs.length) throw new Error('WGSL: ' + errs.map(m => `${m.lineNum}:${m.linePos} ${m.message}`).join('; '));
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    ...Array.from({ length: 8 }, (_, k) => ({ binding: k + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }))] });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const pipe = Object.fromEntries(['predict', 'clearCells', 'insert', 'neighbours', 'lambda', 'delta', 'applyDx', 'velocity']
    .map(e => [e, device.createComputePipeline({ layout: pl, compute: { module, entryPoint: e } })]));
  const bg = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: uni } }, ...['pos', 'vel', 'x0', 'aux', 'wallG', 'dX', 'cells', 'nbr'].map((k, q) => ({ binding: q + 1, resource: { buffer: B[k] } }))] });
  let lastDt = 0;
  // steps substeps van dt, in één command buffer.
  const step = (dt, steps = 1) => {
    if (dt !== lastDt) { setParams(dt); lastDt = dt; }
    const enc = device.createCommandEncoder(), pass = enc.beginComputePass(); pass.setBindGroup(0, bg);
    const run = (e, count) => { pass.setPipeline(pipe[e]); pass.dispatchWorkgroups(Math.ceil(count / WG)); };
    for (let s = 0; s < steps; s++) {
      run('predict', n); run('clearCells', nc); run('insert', n); run('neighbours', n);
      for (let it = 0; it < iters; it++) { run('lambda', n); run('delta', n); run('applyDx', n); }
      run('velocity', n);
    }
    pass.end(); device.queue.submit([enc.finish()]);
  };
  const read = async (which = 'pos') => {
    const rb = device.createBuffer({ size: 16 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B[which], 0, rb, 0, 16 * n); device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const out = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); rb.destroy(); return out;
  };
  // Controle: liep een cel of burenlijst over?
  const overflow = async () => {
    const rb = device.createBuffer({ size: 4 * n * (MAXN + 1), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(B.nbr, 0, rb, 0, 4 * n * (MAXN + 1)); device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const a = new Uint32Array(rb.getMappedRange()); let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, a[i * (MAXN + 1)]); rb.unmap(); rb.destroy();
    return { maxNeighbours: mx, MAXN, MAXC };
  };
  const done = () => device.queue.onSubmittedWorkDone();
  return { step, read, overflow, done, upload, adapterInfo: adapter.info ?? {} };
}
