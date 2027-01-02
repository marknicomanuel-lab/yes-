// sim.js — de demo-scène: dambreak + drijvende bol, koud PBF 2×2 (optie B), in de browser.
// Zelfde code als de metingen (../code/pbf.js), zelfde koppeling als ../code/float.js.
import { createState, FRAME_DT } from '../code/state.js';
import { pbfStep } from '../code/pbf.js';

const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI), g = -9.81, RHO = 1000;

export function makeScene({ d = 0.025, R = 0.06, rhoBall = 500, Lx = 0.8, Ly = 0.5, Lz = 0.3, col = [0.3, 0.3] } = {}) {
  const H = 2 * d;
  const walls = [{ n: [0, 1, 0], o: 0 }, { n: [0, -1, 0], o: -Ly }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
  const b = { x: Lx * 0.7, y: 0.35, z: Lz / 2, vx: 0, vy: 0, vz: 0, R, M: rhoBall * 4 / 3 * Math.PI * R ** 3 };
  const water = [];
  for (let i = 0; i < Math.round(col[0] / d); i++) for (let j = 0; j < Math.round(col[1] / d); j++) for (let k = 0; k < Math.round(Lz / d); k++)
    water.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
  const rel = [], m = Math.ceil(R / d);
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++)
    if (Math.hypot(i * d, j * d, k * d) <= R) rel.push([i * d, j * d, k * d]);
  const nw = water.length, n = nw + rel.length, s = createState(n, 0), fixed = new Uint8Array(n);
  const Vb = (4 / 3) * Math.PI * R ** 3 / rel.length;
  water.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; });
  for (let i = 0; i < n; i++) { s.volume[i] = i < nw ? d ** 3 : Vb; s.mass[i] = RHO * s.volume[i]; if (i >= nw) fixed[i] = 1; }
  return { s, b, rel, nw, d, H, Lx, Ly, Lz, P: { H, rhoRel, iters: 2, omega: 1, gravity: g, walls, fixed }, sub: 2 };
}

// Eén frame (1/60 s): per substep bol voorspellen, water oplossen, impuls terug naar de bol.
export function stepFrame(sc) {
  const { s, b, rel, nw, P } = sc, dt = FRAME_DT / sc.sub, Mw = nw * s.mass[0];
  for (let k = 0; k < sc.sub; k++) {
    const ox = b.x, oy = b.y, oz = b.z;
    b.vy += g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    rel.forEach(([x, y, z], q) => { const i = nw + q; s.x[i] = b.x + x; s.y[i] = b.y + y; s.z[i] = b.z + z; s.vx[i] = s.vy[i] = s.vz[i] = 0; });
    const P0 = [0, 0, 0], P1 = [0, 0, 0];
    for (let i = 0; i < nw; i++) { P0[0] += s.mass[i] * s.vx[i]; P0[1] += s.mass[i] * s.vy[i]; P0[2] += s.mass[i] * s.vz[i]; }
    const st = pbfStep(s, dt, P, sc.stats); // sc.stats optioneel (r64: diagnose)
    for (let i = 0; i < nw; i++) { P1[0] += s.mass[i] * s.vx[i]; P1[1] += s.mass[i] * s.vy[i]; P1[2] += s.mass[i] * s.vz[i]; }
    const J = [0, 1, 2].map(c => P1[c] - P0[c] - (c === 1 ? Mw * g * dt : 0) - st.Jwall[c] - st.Jclamp[c]);
    b.x -= J[0] * dt / b.M; b.y -= J[1] * dt / b.M; b.z -= J[2] * dt / b.M;
    for (let i = 0; i < nw; i++) {
      const dx = s.x[i] - b.x, dy = s.y[i] - b.y, dz = s.z[i] - b.z, r = Math.hypot(dx, dy, dz);
      if (r >= b.R || r === 0) continue;
      const push = (b.R - r) * s.mass[i] / (s.mass[i] + b.M), pw = (b.R - r) - push, ux = dx / r, uy = dy / r, uz = dz / r;
      s.x[i] += pw * ux; s.y[i] += pw * uy; s.z[i] += pw * uz; s.vx[i] += pw * ux / dt; s.vy[i] += pw * uy / dt; s.vz[i] += pw * uz / dt;
      b.x -= push * ux; b.y -= push * uy; b.z -= push * uz;
    }
    // bol binnen de tank
    b.x = Math.min(Math.max(b.x, b.R), sc.Lx - b.R); b.y = Math.min(Math.max(b.y, b.R), sc.Ly - b.R); b.z = Math.min(Math.max(b.z, b.R), sc.Lz - b.R);
    b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt; b.vz = (b.z - oz) / dt;
  }
}
