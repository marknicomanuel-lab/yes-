// reference.js — kleine, deterministische CPU-referentie (stap 1, herzien r33).
// Doel: juistheid, niet snelheid. Elke latere (GPU- of AI-)versie moet
// dezelfde contactset en dezelfde invarianten halen als deze referentie.
//
// Model: bollen met een lineaire veer-demper in de normaalrichting
// (expliciete DEM), zonder wrijving en zonder trekkracht. Dit is een
// CONTACTREFERENTIE, nog geen water- of zandmodel (ChatGPT r29, punt 1):
// het materiaal-ID verandert hier alleen de massa.
//
// Eén indexruimte voor alles: id < n is een deeltje, id >= n is lichaam
// (id − n). Zo zijn deeltje–deeltje, deeltje–lichaam en lichaam–lichaam
// hetzelfde soort paar, en kan elke buurzoekmethode (brute kracht of
// hashgrid) dezelfde lijst paren opleveren die de krachtstap gebruikt.

// --- toegang tot de uniforme indexruimte --------------------------------
export function count(s) { return s.n + s.nb; }
const P = (s, id) => id < s.n;
export const posX = (s, id) => P(s, id) ? s.x[id] : s.bx[id - s.n];
export const posY = (s, id) => P(s, id) ? s.y[id] : s.by[id - s.n];
export const posZ = (s, id) => P(s, id) ? s.z[id] : s.bz[id - s.n];
export const rad = (s, id) => P(s, id) ? s.radius[id] : s.bradius[id - s.n];
const velX = (s, id) => P(s, id) ? s.vx[id] : s.bvx[id - s.n];
const velY = (s, id) => P(s, id) ? s.vy[id] : s.bvy[id - s.n];
const velZ = (s, id) => P(s, id) ? s.vz[id] : s.bvz[id - s.n];
const massOf = (s, id) => P(s, id) ? s.mass[id] : s.bmass[id - s.n];

// --- invoercontrole (ChatGPT r29, punt 4) --------------------------------
// Massa en straal moeten eindig en > 0 zijn: Infinity passeert "> 0" wel,
// maar een oneindige massa hoort later een expliciet vast object te zijn
// (inverse massa 0), niet een getal dat toevallig door de toets komt.
const okPos = v => Number.isFinite(v) && v > 0;
export function validate(s, dt, params) {
  const lens = [['x', s.n], ['vx', s.n], ['mass', s.n], ['radius', s.n], ['material', s.n], ['bx', s.nb], ['bmass', s.nb], ['bradius', s.nb]];
  for (const [k, len] of lens) if (s[k].length !== len) throw new Error(`${k}: lengte ${s[k].length}, verwacht ${len}`);
  for (const [k, len] of [['volume', s.n], ['bvolume', s.nb], ['bfixed', s.nb]])
    if (s[k] && s[k].length !== len) throw new Error(`${k}: lengte ${s[k].length}, verwacht ${len}`);
  for (const k of ['volume', 'bvolume']) if (s[k]) for (const v of s[k])
    if (!(Number.isFinite(v) && v >= 0)) throw new Error(`${k}: moet eindig en ≥ 0 zijn (0 = uit straal)`);
  for (let i = 0; i < s.n; i++) if (s.material[i] > 2) throw new Error(`deeltje ${i}: onbekend materiaal ${s.material[i]}`);
  if (dt !== undefined && !okPos(dt)) throw new Error('dt moet eindig en > 0 zijn');
  if (params && !(okPos(params.k) && Number.isFinite(params.c) && params.c >= 0 && Number.isFinite(params.gravity)))
    throw new Error('k > 0, c ≥ 0 en eindige zwaartekracht vereist');
  for (let id = 0; id < count(s); id++) {
    const m = massOf(s, id), r = rad(s, id);
    if (!okPos(m) || !okPos(r)) throw new Error(`id ${id}: massa en straal moeten eindig en > 0 zijn`);
    for (const v of [posX(s, id), posY(s, id), posZ(s, id), velX(s, id), velY(s, id), velZ(s, id)])
      if (!Number.isFinite(v)) throw new Error(`id ${id}: niet-eindige invoer`);
  }
}

// --- buren zoeken: brute kracht, de maatstaf voor elke snellere methode ---
// Geeft unieke paren (a < b) die elkaar raken, oplopend gesorteerd.
export function bruteForcePairs(s) {
  const out = [];
  const N = count(s);
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) if (touching(s, a, b)) out.push(a, b);
  return Int32Array.from(out);
}

export function touching(s, a, b) {
  const dx = posX(s, a) - posX(s, b), dy = posY(s, a) - posY(s, b), dz = posZ(s, a) - posZ(s, b);
  const rs = rad(s, a) + rad(s, b);
  return dx * dx + dy * dy + dz * dz < rs * rs;
}

// --- krachtwet -----------------------------------------------------------
export function contactForce(overlap, relVn, k, c) {
  // Veer (k·overlap) min demping (c·vn); nooit trekken, want dat zou
  // kleverigheid geven. relVn < 0 betekent: ze naderen elkaar.
  const f = k * overlap - c * relVn;
  return f > 0 ? f : 0;
}

// Normaal van b naar a. Vallen a en b exact samen, dan kiezen we een
// vaste richting (+x van b naar a, met a < b). Omdat elk paar één keer in
// vaste volgorde wordt verwerkt, krijgt de ander automatisch −x: de twee
// worden uit elkaar geduwd in plaats van overgeslagen (ChatGPT r29, punt 2).
function normal(dx, dy, dz) {
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 === 0) return [1, 0, 0, 0];
  const d = Math.sqrt(d2);
  return [dx / d, dy / d, dz / d, d];
}

// Werkbuffers één keer aanmaken en elke stap nulstellen (ChatGPT r29, punt 5).
function work(s) {
  const N = count(s);
  if (!s._f || s._f.length !== 3 * N) s._f = new Float64Array(3 * N);
  else s._f.fill(0);
  return s._f;
}

// Eén substep. `pairs` komt van bruteForcePairs of van een snellere methode;
// standaard brute kracht, zodat de referentie op zichzelf staat.
export function step(s, dt, params, pairs = bruteForcePairs(s)) {
  const { k, c, gravity } = params;
  const f = work(s);

  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    const [nx, ny, nz, d] = normal(posX(s, a) - posX(s, b), posY(s, a) - posY(s, b), posZ(s, a) - posZ(s, b));
    const overlap = rad(s, a) + rad(s, b) - d;
    if (overlap <= 0) continue;
    const vn = (velX(s, a) - velX(s, b)) * nx + (velY(s, a) - velY(s, b)) * ny + (velZ(s, a) - velZ(s, b)) * nz;
    const F = contactForce(overlap, vn, k, c);
    // Actie = reactie: +F op a, −F op b. Dit geldt voor elk soort paar,
    // dus ook in de koppeling deeltje–lichaam en tussen lichamen onderling.
    f[3 * a] += F * nx; f[3 * a + 1] += F * ny; f[3 * a + 2] += F * nz;
    f[3 * b] -= F * nx; f[3 * b + 1] -= F * ny; f[3 * b + 2] -= F * nz;
  }

  // Symplectische Euler: eerst snelheid, dan positie met de nieuwe snelheid.
  // Stabieler dan gewone Euler bij veren, en even goedkoop.
  integrate(s.n, s.x, s.y, s.z, s.vx, s.vy, s.vz, s.mass, f, 0, dt, gravity);
  integrate(s.nb, s.bx, s.by, s.bz, s.bvx, s.bvy, s.bvz, s.bmass, f, s.n, dt, gravity);
}

function integrate(n, x, y, z, vx, vy, vz, m, f, off, dt, g) {
  for (let i = 0; i < n; i++) {
    const inv = 1 / m[i], j = 3 * (off + i);
    vx[i] += dt * f[j] * inv;
    vy[i] += dt * (f[j + 1] * inv + g);
    vz[i] += dt * f[j + 2] * inv;
    x[i] += dt * vx[i]; y[i] += dt * vy[i]; z[i] += dt * vz[i];
  }
}

// --- invarianten ---------------------------------------------------------
export function totalMass(s) {
  let m = 0;
  for (let id = 0; id < count(s); id++) m += massOf(s, id);
  return m;
}

export function totalMomentum(s) {
  let px = 0, py = 0, pz = 0;
  for (let id = 0; id < count(s); id++) {
    const m = massOf(s, id);
    px += m * velX(s, id); py += m * velY(s, id); pz += m * velZ(s, id);
  }
  return [px, py, pz];
}

export function kineticEnergy(s) {
  let e = 0;
  for (let id = 0; id < count(s); id++)
    e += 0.5 * massOf(s, id) * (velX(s, id) ** 2 + velY(s, id) ** 2 + velZ(s, id) ** 2);
  return e;
}

// Veerenergie ½·k·overlap², elk contact één keer (ChatGPT r29, punt 4).
export function potentialEnergy(s, k, pairs = bruteForcePairs(s)) {
  let e = 0;
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    const d = Math.hypot(posX(s, a) - posX(s, b), posY(s, a) - posY(s, b), posZ(s, a) - posZ(s, b));
    const ov = rad(s, a) + rad(s, b) - d;
    if (ov > 0) e += 0.5 * k * ov * ov;
  }
  return e;
}

// Alle arrays die de toestand bepalen, voor NaN- en determinismetoetsen.
export const STATE_ARRAYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'mass', 'radius', 'volume', 'material',
  'bx', 'by', 'bz', 'bvx', 'bvy', 'bvz', 'bmass', 'bradius', 'bvolume', 'bfixed'];
