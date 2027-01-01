// ccd.js — analytische botsingstijd voor bollen (stap 3a, op verzoek van ChatGPT r30).
// CCD = continuous collision detection: niet kijken of bollen NA de stap
// overlappen, maar WANNEER in de stap ze elkaar voor het eerst raken. Zo kan
// een bol van 40 m/s niet meer door een andere heen "springen".
//
// Dit is een REFERENTIE (harde bollen, exacte impuls), geen snelle solver:
// event-gedreven, brute kracht over paren. Elke snellere methode (DEM, XPBD,
// AI) kan hiermee vergeleken worden op penetratie, tunneling en restitutie.
import { count, rad } from './reference.js';

const get = (s, id) => id < s.n
  ? [s.x[id], s.y[id], s.z[id], s.vx[id], s.vy[id], s.vz[id], s.mass[id]]
  : [s.bx[id - s.n], s.by[id - s.n], s.bz[id - s.n], s.bvx[id - s.n], s.bvy[id - s.n], s.bvz[id - s.n], s.bmass[id - s.n]];

function addVel(s, id, dvx, dvy, dvz) {
  if (id < s.n) { s.vx[id] += dvx; s.vy[id] += dvy; s.vz[id] += dvz; }
  else { const b = id - s.n; s.bvx[b] += dvx; s.bvy[b] += dvy; s.bvz[b] += dvz; }
}

function drift(s, t) {
  for (let i = 0; i < s.n; i++) { s.x[i] += t * s.vx[i]; s.y[i] += t * s.vy[i]; s.z[i] += t * s.vz[i]; }
  for (let b = 0; b < s.nb; b++) { s.bx[b] += t * s.bvx[b]; s.by[b] += t * s.bvy[b]; s.bz[b] += t * s.bvz[b]; }
}

// Eerste t ≥ 0 waarop |r + t·u| = R, met r = x_a − x_b en u = v_a − v_b.
// Kwadratisch: (u·u)t² + 2(r·u)t + (r·r − R²) = 0 (Real-Time Rendering §25.11).
// Geeft Infinity als ze elkaar niet naderen of missen, en 0 bij een overlap
// die nog nadert (startoverlap wordt apart geteld, zie ccdStep).
export function timeOfImpact(rx, ry, rz, ux, uy, uz, R) {
  const c = rx * rx + ry * ry + rz * rz - R * R;
  const b = rx * ux + ry * uy + rz * uz; // halve b: r·u
  if (b >= 0) return Infinity;           // uit elkaar of evenwijdig: geen botsing
  if (c <= 0) return 0;                  // al in contact en naderend
  const a = ux * ux + uy * uy + uz * uz;
  const disc = b * b - a * c;
  if (disc < 0) return Infinity;         // ze missen elkaar
  // Numeriek stabiele vorm van de kleinste wortel: c / (−b + √disc).
  return c / (-b + Math.sqrt(disc));
}

// Eén stap van lengte dt: spring van botsing naar botsing, pas bij elke
// botsing een impuls toe, en simuleer de resterende tijd. Geen tijd wordt
// overgeslagen of ingekort (ChatGPT r30: "geen genegeerde resttijd").
// e = restitutiecoëfficiënt (1 = volkomen elastisch).
export function ccdStep(s, dt, e, maxEvents = 10000) {
  const N = count(s);
  let left = dt, events = 0, startOverlaps = 0;
  while (left > 0) {
    // Vroegste botsing over alle paren (brute kracht: dit is de referentie).
    let tMin = Infinity, A = -1, B = -1;
    for (let a = 0; a < N; a++) {
      const [ax, ay, az, avx, avy, avz] = get(s, a);
      for (let b = a + 1; b < N; b++) {
        const [bx, by, bz, bvx, bvy, bvz] = get(s, b);
        const t = timeOfImpact(ax - bx, ay - by, az - bz, avx - bvx, avy - bvy, avz - bvz, rad(s, a) + rad(s, b));
        if (t < tMin) { tMin = t; A = a; B = b; }
      }
    }
    if (tMin > left) { drift(s, left); break; }
    drift(s, tMin);
    left -= tMin;
    if (tMin === 0) startOverlaps++;
    // Impuls langs de normaal: J = −(1+e)·u_n / (w_a + w_b), met w = 1/m.
    const [ax, ay, az, avx, avy, avz, ma] = get(s, A);
    const [bx, by, bz, bvx, bvy, bvz, mb] = get(s, B);
    let nx = ax - bx, ny = ay - by, nz = az - bz;
    const d = Math.hypot(nx, ny, nz) || 1;
    if (d === 1 && nx === 0 && ny === 0 && nz === 0) nx = 1; // samenvallend: vaste richting
    nx /= d; ny /= d; nz /= d;
    const un = (avx - bvx) * nx + (avy - bvy) * ny + (avz - bvz) * nz; // < 0: naderend
    const J = -(1 + e) * un / (1 / ma + 1 / mb);
    // +J op a, −J op b: actie = reactie, impuls exact behouden.
    addVel(s, A, J * nx / ma, J * ny / ma, J * nz / ma);
    addVel(s, B, -J * nx / mb, -J * ny / mb, -J * nz / mb);
    // Na de impuls is u_n ≥ 0, dus timeOfImpact geeft voor dit paar Infinity:
    // geen oneindige herbotsing. Een echte herbotsing (via een derde bol)
    // wordt in een volgende iteratie gewoon gevonden.
    if (++events > maxEvents) throw new Error('te veel botsingen in één stap (vastgelopen cluster?)');
  }
  return { events, startOverlaps };
}
