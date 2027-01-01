// reference.js — kleine, deterministische CPU-referentie (stap 1).
// Doel: juistheid, niet snelheid. Elke latere (GPU- of AI-)versie moet
// dezelfde invarianten halen als deze referentie.
//
// Model: bollen met een lineaire veer-demper in de normaalrichting
// (expliciete DEM), zonder wrijving. Elk contact geeft een kracht +F op de
// één en −F op de ander. Dat is actie = reactie, dus de totale impuls blijft
// behouden tot op afrondingsfouten. Bewust O(n²): simpel en controleerbaar.

export function contactForce(dist, rSum, relVn, k, c) {
  // Overlap > 0 betekent contact. Kracht = veer (k·overlap) − demping (c·vn).
  // Geen trekkracht: kleverig gedrag zou energie en gedrag vertekenen.
  const overlap = rSum - dist;
  if (overlap <= 0) return 0;
  const f = k * overlap - c * relVn;
  return f > 0 ? f : 0;
}

export function step(s, dt, params) {
  const { k, c, gravity } = params;
  const n = s.n, nb = s.nb;
  const fx = new Float64Array(n), fy = new Float64Array(n), fz = new Float64Array(n);
  const gx = new Float64Array(nb), gy = new Float64Array(nb), gz = new Float64Array(nb);

  // 1) Deeltje–deeltje. Paar (i, j) één keer, kracht symmetrisch verdeeld.
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      pairForce(s.x[i], s.y[i], s.z[i], s.vx[i], s.vy[i], s.vz[i],
                s.x[j], s.y[j], s.z[j], s.vx[j], s.vy[j], s.vz[j],
                s.radius[i] + s.radius[j], k, c, (ax, ay, az) => {
        fx[i] += ax; fy[i] += ay; fz[i] += az;
        fx[j] -= ax; fy[j] -= ay; fz[j] -= az;
      });
    }
  }

  // 2) Deeltje–star lichaam: de koppeling. Zelfde wet, zelfde symmetrie,
  //    zodat de koppeling impuls uitwisselt in plaats van ze te maken.
  for (let b = 0; b < nb; b++) {
    for (let i = 0; i < n; i++) {
      pairForce(s.bx[b], s.by[b], s.bz[b], s.bvx[b], s.bvy[b], s.bvz[b],
                s.x[i], s.y[i], s.z[i], s.vx[i], s.vy[i], s.vz[i],
                s.bradius[b] + s.radius[i], k, c, (ax, ay, az) => {
        gx[b] += ax; gy[b] += ay; gz[b] += az;
        fx[i] -= ax; fy[i] -= ay; fz[i] -= az;
      });
    }
  }

  // 3) Symplectische Euler: eerst snelheid, dan positie met de nieuwe
  //    snelheid. Stabieler dan gewone Euler bij veren, even goedkoop.
  for (let i = 0; i < n; i++) {
    const inv = 1 / s.mass[i];
    s.vx[i] += dt * fx[i] * inv;
    s.vy[i] += dt * (fy[i] * inv + gravity);
    s.vz[i] += dt * fz[i] * inv;
    s.x[i] += dt * s.vx[i]; s.y[i] += dt * s.vy[i]; s.z[i] += dt * s.vz[i];
  }
  for (let b = 0; b < nb; b++) {
    const inv = 1 / s.bmass[b];
    s.bvx[b] += dt * gx[b] * inv;
    s.bvy[b] += dt * (gy[b] * inv + gravity);
    s.bvz[b] += dt * gz[b] * inv;
    s.bx[b] += dt * s.bvx[b]; s.by[b] += dt * s.bvy[b]; s.bz[b] += dt * s.bvz[b];
  }
}

// Kracht op A door B (de aanroeper geeft −kracht aan B).
function pairForce(ax, ay, az, avx, avy, avz, bx, by, bz, bvx, bvy, bvz, rSum, k, c, apply) {
  const dx = ax - bx, dy = ay - by, dz = az - bz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= rSum * rSum || d2 === 0) return; // d2 = 0: geen normaal, overslaan
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d, nz = dz / d;
  // Relatieve normaalsnelheid; negatief = naar elkaar toe.
  const vn = (avx - bvx) * nx + (avy - bvy) * ny + (avz - bvz) * nz;
  const f = contactForce(d, rSum, vn, k, c);
  if (f > 0) apply(f * nx, f * ny, f * nz);
}

// Invarianten die elke versie moet halen.
export function totalMass(s) {
  let m = 0;
  for (let i = 0; i < s.n; i++) m += s.mass[i];
  for (let b = 0; b < s.nb; b++) m += s.bmass[b];
  return m;
}

export function totalMomentum(s) {
  let px = 0, py = 0, pz = 0;
  for (let i = 0; i < s.n; i++) { px += s.mass[i] * s.vx[i]; py += s.mass[i] * s.vy[i]; pz += s.mass[i] * s.vz[i]; }
  for (let b = 0; b < s.nb; b++) { px += s.bmass[b] * s.bvx[b]; py += s.bmass[b] * s.bvy[b]; pz += s.bmass[b] * s.bvz[b]; }
  return [px, py, pz];
}

export function kineticEnergy(s) {
  let e = 0;
  for (let i = 0; i < s.n; i++) e += 0.5 * s.mass[i] * (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2);
  for (let b = 0; b < s.nb; b++) e += 0.5 * s.bmass[b] * (s.bvx[b] ** 2 + s.bvy[b] ** 2 + s.bvz[b] ** 2);
  return e;
}

// Vingerafdruk van de toestand, om determinisme te toetsen.
export function checksum(s) {
  let h = 0;
  for (const a of [s.x, s.y, s.z, s.vx, s.vy, s.vz, s.bx, s.by, s.bz]) {
    for (let i = 0; i < a.length; i++) h = (h * 31 + a[i] * 1e6) % 1e12;
  }
  return h;
}
